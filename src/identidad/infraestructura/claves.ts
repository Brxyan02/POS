import { randomBytes, randomInt, scrypt, timingSafeEqual } from "node:crypto";
import { ErrorDominio } from "../../shared/errores.ts";

const COSTO = { N: 32_768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 };
const LARGO = 32;
const ALFABETO = "abcdefghjkmnpqrstuvwxyz23456789";

const SIMULTANEAS = 2;
const EN_ESPERA = 20;
let activas = 0;
const cola: (() => void)[] = [];

async function derivar(clave: string, sal: Buffer): Promise<Buffer> {
  if (activas >= SIMULTANEAS) {
    if (cola.length >= EN_ESPERA) throw new ErrorDominio("CONFLICTO", "Hay demasiados ingresos a la vez. Intenta de nuevo.");
    await new Promise<void>((seguir) => { cola.push(seguir); });
  } else activas += 1;
  try {
    return await ejecutar(clave, sal);
  } finally {
    const siguiente = cola.shift();
    if (siguiente === undefined) activas -= 1;
    else siguiente();
  }
}

function ejecutar(clave: string, sal: Buffer): Promise<Buffer> {
  return new Promise((resolver, rechazar) => {
    scrypt(clave.normalize("NFC"), sal, LARGO, COSTO, (error, derivada) => {
      if (error === null) resolver(derivada);
      else rechazar(error);
    });
  });
}

export async function cifrar(clave: string): Promise<string> {
  const sal = randomBytes(16);
  return `scrypt$${sal.toString("base64url")}$${(await derivar(clave, sal)).toString("base64url")}`;
}

const senuelo = cifrar(randomBytes(32).toString("base64url"));

export async function coincide(clave: string, cifrada: string | undefined): Promise<boolean> {
  const [, sal = "", esperada = ""] = (cifrada ?? await senuelo).split("$");
  const derivada = await derivar(clave, Buffer.from(sal, "base64url"));
  const guardada = Buffer.from(esperada, "base64url");
  return guardada.length === derivada.length && timingSafeEqual(derivada, guardada) && cifrada !== undefined;
}

export function generarClaveTemporal(): string {
  const grupo = () => Array.from({ length: 4 }, () => ALFABETO.charAt(randomInt(ALFABETO.length))).join("");
  return `${grupo()}-${grupo()}-${grupo()}`;
}
