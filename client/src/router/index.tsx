import { createBrowserRouter, Navigate } from "react-router-dom";
import { PublicRoute } from "@/components/routes/PublicRoute";
import { PrivateRoute } from "@/components/routes/PrivateRoute";
import LoginPage from "@/pages/auth/LoginPage";
import SignupPage from "@/pages/auth/SignupPage";
import DashboardPage from "@/pages/dashboard/DashboardPage";
import GroupsPage from "@/pages/groups/GroupsPage";
import SettingsPage from "@/pages/settings/SettingsPage";
import GroupLayout from "@/pages/groups/GroupLayout";
import GroupOverviewPage from "@/pages/groups/GroupOverviewPage";
import GroupExpensesPage from "@/pages/groups/GroupExpensesPage";
import GroupBalancesPage from "@/pages/groups/GroupBalancesPage";
import GroupSettlementsPage from "@/pages/groups/GroupSettlementsPage";
import GroupMembersPage from "@/pages/groups/GroupMembersPage";
import GroupAnonymousMessagesPage from "@/pages/groups/GroupAnonymousMessagesPage";
import GroupSettingsPage from "@/pages/groups/GroupSettingsPage";
import GroupChoresPage from "@/pages/groups/GroupChoresPage";
import GroupChoreDetailPage from "@/pages/groups/GroupChoreDetailPage";
import GroupChoreFinesPage from "@/pages/groups/GroupChoreFinesPage";
import { AuthLayout } from "@/components/layout/AuthLayout";
import { AppLayout } from "@/components/layout/AppLayout";

export const router = createBrowserRouter([
  // ─── Public routes (redirect to /dashboard if already logged in) ─────────
  {
    element: <PublicRoute />,
    children: [
      {
        element: <AuthLayout />,
        children: [
          { path: "/login", element: <LoginPage /> },
          { path: "/signup", element: <SignupPage /> },
        ],
      },
    ],
  },

  // ─── Private routes (redirect to /login if not authenticated) ────────────
  {
    element: <PrivateRoute />,
    children: [
      {
        element: <AppLayout />,
        children: [
          { path: "/dashboard", element: <DashboardPage /> },
          { path: "/settings", element: <SettingsPage /> },
          { path: "/groups", element: <GroupsPage /> },
          {
            path: "/groups/:groupId",
            element: <GroupLayout />,
            children: [
              { index: true, element: <GroupOverviewPage /> },
              { path: "expenses", element: <GroupExpensesPage /> },
              { path: "balances", element: <GroupBalancesPage /> },
              { path: "settlements", element: <GroupSettlementsPage /> },
              { path: "chores", element: <GroupChoresPage /> },
              { path: "chores/:choreId", element: <GroupChoreDetailPage /> },
              { path: "fines", element: <GroupChoreFinesPage /> },
              { path: "members", element: <GroupMembersPage /> },
              { path: "messages", element: <GroupAnonymousMessagesPage /> },
              { path: "settings", element: <GroupSettingsPage /> },
            ],
          },
          // Add more protected routes here as the app grows
        ],
      },
    ],
  },

  // ─── Catch-all ────────────────────────────────────────────────────────────
  { path: "/", element: <Navigate to="/login" replace /> },
  { path: "*", element: <Navigate to="/login" replace /> },
]);
