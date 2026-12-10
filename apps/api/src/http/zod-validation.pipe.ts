import { BadRequestException, type PipeTransform } from "@nestjs/common";
import type { z } from "zod";

/** Valida cuerpo o query con un esquema de @trazo/shared; un fallo es 400 `invalid_request`. */
export class ZodValidationPipe<S extends z.ZodType> implements PipeTransform<unknown, z.output<S>> {
  constructor(private readonly schema: S) {}

  transform(value: unknown): z.output<S> {
    const result = this.schema.safeParse(value);
    if (!result.success) throw new BadRequestException();
    return result.data;
  }
}
