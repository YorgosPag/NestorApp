'use client';

import { AccountRoutes } from '@/components/account/account-routes';

export default function NotificationsPage() {
  const Notifications = AccountRoutes.AccountNotifications;
  return <Notifications />;
}
