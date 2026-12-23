import { randomUUID } from "node:crypto";
import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  HttpException,
  HttpStatus,
  Inject,
  NotFoundException,
  Post,
  Req,
  Res,
  ServiceUnavailableException,
  UnauthorizedException,
  UseGuards,
} from "@nestjs/common";
import type { Response } from "express";
import { API_SETTINGS, ApiSettings } from "../config/environment";
import { DatabaseService } from "../database/database.service";
import { AuthRequest, isActive, OriginGuard, SessionGuard } from "./access";
import { DemoAccess, matchesDemoRoles } from "./demo-access";
import { PasswordLogin } from "./dto";
import { IDENTITY_PROVIDER, IdentityProvider } from "./oidc";
import { verifyPassword } from "./password";
import { SessionService, sessionDurationMs } from "./session.service";
import {
  cookieName,
  cookieOptions,
  newToken,
  readToken,
  tokenHash,
} from "./tokens";

const flowDurationMs = 5 * 60 * 1000;

@Controller("auth")
export class AuthController {
  private passwordAttempts: number[] = [];
  private passwordInFlight = 0;

  constructor(
    @Inject(API_SETTINGS) private readonly settings: ApiSettings,
    @Inject(IDENTITY_PROVIDER)
    private readonly identityProvider: IdentityProvider | null,
    @Inject("DEMO_ACCESS") private readonly demoAccess: DemoAccess | null,
    private readonly database: DatabaseService,
    private readonly sessions: SessionService,
  ) {}

  private redirectUrl(): URL {
    return new URL("/api/auth/entra/callback", this.settings.auth.origin);
  }

  private sessionCookie(request: AuthRequest): string | undefined {
    return readToken(request, cookieName(this.settings.auth, "session"));
  }

  private setSessionCookie(response: Response, token: string): void {
    response.cookie(cookieName(this.settings.auth, "session"), token, {
      ...cookieOptions(this.settings.auth, "session"),
      maxAge: sessionDurationMs,
    });
  }

  @Get("methods")
  @Header("Cache-Control", "no-store")
  methods() {
    return {
      entra: Boolean(this.identityProvider),
      emergency: this.settings.auth.emergencyEnabled,
      ...(this.demoAccess ? { demo: this.demoAccess.credentials } : {}),
    };
  }

  @Get("session")
  @Header("Cache-Control", "no-store")
  @UseGuards(SessionGuard)
  session(@Req() request: AuthRequest) {
    return {
      ...request.sessionAccount,
      ...(request.blindCounting ? { blindCounting: true } : {}),
      ...(this.demoAccess ? { demoEnabled: true } : {}),
    };
  }

  @Get("entra")
  async start(
    @Req() request: AuthRequest,
    @Res() response: Response,
  ): Promise<void> {
    if (!this.identityProvider) throw new NotFoundException();
    const flow = { state: newToken(), nonce: newToken(), verifier: newToken() };
    const id = newToken();
    let target: URL;
    try {
      target = await this.identityProvider.authorizationUrl(
        this.redirectUrl(),
        flow,
      );
    } catch {
      throw new ServiceUnavailableException();
    }
    const name = cookieName(this.settings.auth, "oidc");
    const previous = readToken(request, name);
    await this.database.$transaction([
      this.database.oidcFlow.deleteMany({
        where: {
          OR: [
            { expiresAt: { lte: new Date() } },
            ...(previous ? [{ tokenHash: tokenHash(previous) }] : []),
          ],
        },
      }),
      this.database.oidcFlow.create({
        data: {
          ...flow,
          tokenHash: tokenHash(id),
          expiresAt: new Date(Date.now() + flowDurationMs),
        },
      }),
    ]);
    response.set("Cache-Control", "no-store");
    response.cookie(name, id, {
      ...cookieOptions(this.settings.auth, "oidc"),
      maxAge: flowDurationMs,
    });
    response.redirect(303, target.href);
  }

  @Get("entra/callback")
  async callback(
    @Req() request: AuthRequest,
    @Res() response: Response,
  ): Promise<void> {
    if (!this.identityProvider) throw new NotFoundException();
    const requestId = request.requestId ?? randomUUID();
    const name = cookieName(this.settings.auth, "oidc");
    const id = readToken(request, name);
    response.set({
      "Cache-Control": "no-store",
      "Referrer-Policy": "no-referrer",
    });
    response.clearCookie(name, cookieOptions(this.settings.auth, "oidc"));
    const callback = this.redirectUrl();
    const queryStart = request.originalUrl.indexOf("?");
    if (queryStart !== -1)
      callback.search = request.originalUrl.slice(queryStart);
    const state = callback.searchParams.get("state");
    const flow =
      id && state && callback.searchParams.getAll("state").length === 1
        ? await this.consumeFlow(tokenHash(id), state)
        : null;

    let accountId: string | undefined;
    if (flow) {
      const identity = await this.identityProvider
        .exchange(callback, flow)
        .catch(() => null);
      if (
        identity &&
        identity.tenantId === this.settings.auth.entra?.tenantId
      ) {
        const account = await this.database.account.findUnique({
          where: {
            tenantId_objectId: {
              tenantId: identity.tenantId,
              objectId: identity.objectId,
            },
          },
        });
        if (account && isActive(account)) accountId = account.id;
      }
    }
    if (!accountId) {
      if (flow) await this.sessions.recordRejection("entra", requestId);
      response.redirect(303, "/?signin=failed");
      return;
    }

    const token = await this.sessions.issue(
      accountId,
      requestId,
      "entra",
      this.sessionCookie(request),
    );
    this.setSessionCookie(response, token);
    response.redirect(303, "/");
  }

  private async consumeFlow(hash: string, state: string) {
    if (!/^[A-Za-z0-9_-]{43}$/.test(state)) return null;
    const flow = await this.database.oidcFlow.findUnique({
      where: { tokenHash: hash },
    });
    if (!flow || flow.state !== state) return null;
    const deleted = await this.database.oidcFlow.deleteMany({
      where: {
        tokenHash: hash,
        state,
        expiresAt: { gt: new Date() },
      },
    });
    return deleted.count === 1 ? flow : null;
  }

  @Post("emergency")
  @HttpCode(204)
  @Header("Cache-Control", "no-store")
  @UseGuards(OriginGuard)
  async emergency(
    @Body() input: PasswordLogin,
    @Req() request: AuthRequest,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    if (!this.settings.auth.emergencyEnabled) throw new NotFoundException();
    await this.passwordSignIn(request, response, "emergency", async () => {
      const account = await this.database.account.findUnique({
        where: { emergencyLogin: input.login },
      });
      const matches = await verifyPassword(
        input.password,
        account?.passwordHash ?? null,
      );
      return matches && account && isActive(account) ? account.id : undefined;
    });
  }

  @Post("demo")
  @HttpCode(204)
  @Header("Cache-Control", "no-store")
  @UseGuards(OriginGuard)
  async demo(
    @Body() input: PasswordLogin,
    @Req() request: AuthRequest,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    const access = this.demoAccess;
    if (!access) throw new NotFoundException();
    await this.passwordSignIn(request, response, "demo", async () => {
      const identity = await access.authenticate(input.login, input.password);
      if (!identity) return;
      const account = await this.database.account.findUnique({
        where: { employeeRef: identity.employeeRef },
        select: {
          id: true,
          enabled: true,
          employmentStatus: true,
          roles: true,
          employee: { select: { active: true } },
        },
      });
      return account &&
        isActive(account) &&
        account.employee?.active &&
        matchesDemoRoles(identity.persona, account.roles)
        ? account.id
        : undefined;
    });
  }

  private async passwordSignIn(
    request: AuthRequest,
    response: Response,
    method: "emergency" | "demo",
    verify: () => Promise<string | undefined>,
  ): Promise<void> {
    const now = Date.now();
    this.passwordAttempts = this.passwordAttempts.filter(
      (attempt) => now - attempt < 60_000,
    );
    if (this.passwordAttempts.length >= 8 || this.passwordInFlight >= 2) {
      response.set("Retry-After", "60");
      throw new HttpException(
        "Rate limit reached",
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    this.passwordAttempts.push(now);
    this.passwordInFlight++;
    try {
      const requestId = request.requestId ?? randomUUID();
      const accountId = await verify();
      if (!accountId) {
        await this.sessions.recordRejection(method, requestId);
        throw new UnauthorizedException();
      }
      this.setSessionCookie(
        response,
        await this.sessions.issue(
          accountId,
          requestId,
          method,
          this.sessionCookie(request),
        ),
      );
    } finally {
      this.passwordInFlight--;
    }
  }

  @Post("logout")
  @HttpCode(204)
  @Header("Cache-Control", "no-store")
  @UseGuards(OriginGuard)
  async logout(
    @Req() request: AuthRequest,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    await this.sessions.revoke(
      this.sessionCookie(request),
      request.requestId ?? randomUUID(),
    );
    response.clearCookie(
      cookieName(this.settings.auth, "session"),
      cookieOptions(this.settings.auth, "session"),
    );
  }
}
