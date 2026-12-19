export type UserRole =
  | "trabajador"
  | "inspector"
  | "supervisor"
  | "administrador";

export interface User {
  id: string;
  nombre: string;
  apellido: string;
  correo: string;
  rol: UserRole;
  activo: boolean;
}