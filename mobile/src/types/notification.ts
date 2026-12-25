export type NotificationType =
  | "critical"
  | "urgent"
  | "warning"
  | "info";

export type Notification = {
  id: string;
  title: string;
  description: string;
  icon: string;
} & (
  | { type: NotificationType; daysRemaining: number }
  | { type: "warning"; daysRemaining: null; message: string }
);
