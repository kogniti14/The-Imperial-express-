import { redirect } from 'next/navigation';
import { getSession } from '@/lib/auth';
import { getRoleRedirect } from '@/lib/auth-helpers';

export const dynamic = 'force-dynamic';

/**
 * Legacy /complete-profile entry point.
 * NEVER displays a dual Student/School selector! Always redirects strictly
 * to the authenticated user's single assigned role-specific onboarding flow.
 */
export default async function CompleteProfileRouterPage() {
  const session = await getSession();
  if (!session) {
    redirect('/login/student');
  }
  redirect(getRoleRedirect(session.role, session.profileStatus, session.dashboardAccessStatus));
}
