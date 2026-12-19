# Discovery questions and current answers

These answers come from the engineering brief, the project owner's approval and repository inspection. No stakeholder interviews have been recorded.

1. **Where is inventory recorded today?** The current register was unavailable. A blank template or synthetic example can establish its fields and identifiers.
2. **What should the first demonstration cover?** The approved MVP starts with one tagged laptop, a recorded issue and acknowledgment, denied access for an unrelated employee, and a verified return.
3. **How could IT deploy and recover the eventual live service?** The brief proposes an office-only Linux server operated by the IT Head. The verified Compose bundle keeps PostgreSQL and the API private and provides an isolated restore procedure. The company still needs to confirm Entra, HTTPS and recovery arrangements.
