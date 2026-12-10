import { AppError } from "@/lib/errors";

/**
 * PUT a una URL firmada del almacenamiento (S3/R2, otro origen, sin cookies). R2 responde sus
 * errores sin cabeceras CORS: un rechazo llega a fetch como fallo de red. Si hay red, la culpa es
 * del almacenamiento, no de la conexión.
 */
export async function putSignedObject(url: string, init: RequestInit): Promise<void> {
  let response: Response;
  try {
    response = await fetch(url, init);
  } catch (cause) {
    throw new AppError(navigator.onLine === false ? "network/offline" : "storage/upload-failed", { cause });
  }
  if (!response.ok) throw new AppError("storage/upload-failed");
}
