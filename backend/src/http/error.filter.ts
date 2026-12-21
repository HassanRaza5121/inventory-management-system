import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from "@nestjs/common";
import type { Request, Response } from "express";
import { PublicConflict } from "./public-conflict";

export type RequestWithId = Request & { requestId?: string };

const messages: Partial<Record<number, string>> = {
  [HttpStatus.BAD_REQUEST]: "The request is invalid.",
  [HttpStatus.UNAUTHORIZED]: "Authentication is required.",
  [HttpStatus.FORBIDDEN]: "Access is denied.",
  [HttpStatus.NOT_FOUND]: "The resource was not found.",
  [HttpStatus.CONFLICT]: "The request conflicts with the current state.",
  [HttpStatus.TOO_MANY_REQUESTS]: "Too many attempts. Try again later.",
  [HttpStatus.SERVICE_UNAVAILABLE]: "A required service is unavailable.",
};

@Catch()
export class ErrorFilter implements ExceptionFilter {
  private readonly logger = new Logger(ErrorFilter.name);

  catch(error: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const requestId = http.getRequest<RequestWithId>().requestId;
    const response = http.getResponse<Response>();
    const status =
      error instanceof HttpException
        ? error.getStatus()
        : HttpStatus.INTERNAL_SERVER_ERROR;

    if (status >= 500 && status !== HttpStatus.SERVICE_UNAVAILABLE) {
      this.logger.error({ message: "Request failed", status, requestId });
    }

    const fallback =
      status >= 500
        ? "An internal error occurred."
        : "The request could not be processed.";
    response.setHeader("Cache-Control", "no-store");
    response.status(status).json({
      statusCode: status,
      message:
        error instanceof PublicConflict
          ? error.message
          : (messages[status] ?? fallback),
      ...(error instanceof PublicConflict ? { code: error.code } : {}),
      requestId,
    });
  }
}
