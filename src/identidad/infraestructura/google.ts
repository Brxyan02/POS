import { CodeChallengeMethod, OAuth2Client } from "google-auth-library";
import { ErrorDominio } from "../../shared/errores.ts";
import type { PerfilGoogle } from "../aplicacion/sesiones.ts";

export interface SolicitudAutorizacion {
  url: string;
  verificador: string;
}

export interface ProveedorIdentidad {
  solicitar(estado: string): Promise<SolicitudAutorizacion>;
  canjear(codigo: string, verificador: string): Promise<PerfilGoogle>;
}

export function crearProveedorGoogle(config: {
  clientId: string;
  clientSecret: string;
  redirectUri: string;
}): ProveedorIdentidad {
  const cliente = new OAuth2Client(config);

  return {
    async solicitar(estado) {
      const { codeVerifier, codeChallenge } = await cliente.generateCodeVerifierAsync();
      if (codeChallenge === undefined) throw new Error("PKCE challenge was not generated");
      const url = cliente.generateAuthUrl({
        scope: ["openid", "email", "profile"],
        state: estado,
        code_challenge: codeChallenge,
        code_challenge_method: CodeChallengeMethod.S256,
        prompt: "select_account",
      });
      return { url, verificador: codeVerifier };
    },

    async canjear(codigo, verificador) {
      try {
        return await validar(codigo, verificador);
      } catch {
        throw new ErrorDominio("NO_AUTENTICADO", "No se pudo validar el ingreso");
      }
    },
  };

  async function validar(codigo: string, verificador: string): Promise<PerfilGoogle> {
      const { tokens } = await cliente.getToken({ code: codigo, codeVerifier: verificador });
      if (typeof tokens.id_token !== "string") throw new ErrorDominio("NO_AUTENTICADO", "Google no devolvió identidad");
      const ticket = await cliente.verifyIdToken({ idToken: tokens.id_token, audience: config.clientId });
      const datos = ticket.getPayload();
      if (datos?.email === undefined || datos.email_verified !== true) {
        throw new ErrorDominio("NO_AUTENTICADO", "Correo de Google no verificado");
      }
      return { correo: datos.email, nombre: datos.name ?? datos.email };
  }
}
