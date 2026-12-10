import { Controller, Get, Inject } from "@nestjs/common";
import type { HealthResponse } from "@trazo/shared";
import { APP_VERSION } from "../config/tokens.js";

@Controller("health")
export class HealthController {
  constructor(@Inject(APP_VERSION) private readonly version: string) {}

  @Get()
  get(): HealthResponse {
    return { status: "ok", version: this.version };
  }
}
