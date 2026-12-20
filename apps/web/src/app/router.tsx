import { lazy, Suspense, type ComponentType, type ReactNode } from 'react';
import { createBrowserRouter, type RouteObject } from 'react-router';
import { NotFoundPage } from '../pages/not-found-page.tsx';
import { PageLoader } from '../pages/page-loader.tsx';
import { AboutPage } from '../pages/public/about-page.tsx';
import { BookPage } from '../pages/public/book-page.tsx';
import { BranchPage } from '../pages/public/branch-page.tsx';
import { CentersLayout } from '../pages/public/centers-layout.tsx';
import { CentersPage } from '../pages/public/centers-page.tsx';
import { ContactPage } from '../pages/public/contact-page.tsx';
import { HomePage } from '../pages/public/home-page.tsx';
import { RouteErrorPage } from '../pages/route-error-page.tsx';
import { StartPage } from '../pages/start-page.tsx';
import { GuestOnly } from '../features/auth/guards.tsx';
import { PublicLayout } from './layouts/public/public-layout.tsx';

// Shows a page whose code is loaded on demand, with the loader while it arrives.
function suspended(element: ReactNode): ReactNode {
  return <Suspense fallback={<PageLoader />}>{element}</Suspense>;
}

// The same for pages of the public site, where the loader fills the screen so the
// footer stays put while the page arrives.
function publicPage(element: ReactNode): ReactNode {
  return <Suspense fallback={<PageLoader fill />}>{element}</Suspense>;
}

// lazy() loads a page's code only when the page is first opened. Pages that sit in
// one file or folder end up in the same download ("chunk"), so the sign-in screens are
// one chunk and each portal is another, and visitors to the public site fetch neither.
function lazyNamed<Module, Key extends keyof Module>(load: () => Promise<Module>, name: Key) {
  return lazy(async () => ({ default: (await load())[name] as ComponentType }));
}

const ManageAppointmentPage = lazyNamed(
  () => import('../pages/public/manage-appointment-page.tsx'),
  'ManageAppointmentPage',
);

const AuthLayout = lazyNamed(() => import('./layouts/auth/auth-layout.tsx'), 'AuthLayout');
const SignInPage = lazyNamed(() => import('../pages/auth/sign-in-page.tsx'), 'SignInPage');
const ForgotPasswordPage = lazyNamed(
  () => import('../pages/auth/forgot-password-page.tsx'),
  'ForgotPasswordPage',
);
const ResetPasswordPage = lazyNamed(
  () => import('../pages/auth/reset-password-page.tsx'),
  'ResetPasswordPage',
);
const RegisterPage = lazyNamed(() => import('../pages/auth/register-page.tsx'), 'RegisterPage');
const AdminPortal = lazyNamed(() => import('../pages/admin/admin-portal.tsx'), 'AdminPortal');
const AdminDashboardPage = lazyNamed(
  () => import('../pages/admin/admin-dashboard-page.tsx'),
  'AdminDashboardPage',
);
const AdminBranchesPage = lazyNamed(
  () => import('../pages/admin/branches/admin-branches-page.tsx'),
  'AdminBranchesPage',
);
const AdminBranchFormPage = lazyNamed(
  () => import('../pages/admin/branches/admin-branch-form-page.tsx'),
  'AdminBranchFormPage',
);
const AdminCoursesPage = lazyNamed(
  () => import('../pages/admin/courses/admin-courses-page.tsx'),
  'AdminCoursesPage',
);
const AdminCoursePage = lazyNamed(
  () => import('../pages/admin/courses/admin-course-page.tsx'),
  'AdminCoursePage',
);
const AdminCourseFormPage = lazyNamed(
  () => import('../pages/admin/courses/admin-course-form-page.tsx'),
  'AdminCourseFormPage',
);
const AdminRegistrationsPage = lazyNamed(
  () => import('../pages/admin/students/admin-registrations-page.tsx'),
  'AdminRegistrationsPage',
);
const AdminStudentsPage = lazyNamed(
  () => import('../pages/admin/students/admin-students-page.tsx'),
  'AdminStudentsPage',
);
const AdminStudentFormPage = lazyNamed(
  () => import('../pages/admin/students/admin-student-form-page.tsx'),
  'AdminStudentFormPage',
);
const AdminStudentPage = lazyNamed(
  () => import('../pages/admin/students/admin-student-page.tsx'),
  'AdminStudentPage',
);
const AdminAppointmentsPage = lazyNamed(
  () => import('../pages/admin/appointments/admin-appointments-page.tsx'),
  'AdminAppointmentsPage',
);
const AdminMessagesPage = lazyNamed(
  () => import('../pages/admin/messages/admin-messages-page.tsx'),
  'AdminMessagesPage',
);
const AdminNotificationsPage = lazyNamed(
  () => import('../pages/admin/notifications/admin-notifications-page.tsx'),
  'AdminNotificationsPage',
);
const AdminComposePage = lazyNamed(
  () => import('../pages/admin/notifications/admin-compose-page.tsx'),
  'AdminComposePage',
);
const AdminNotificationPage = lazyNamed(
  () => import('../pages/admin/notifications/admin-notification-page.tsx'),
  'AdminNotificationPage',
);
const AdminAttendancePage = lazyNamed(
  () => import('../pages/admin/attendance/admin-attendance-page.tsx'),
  'AdminAttendancePage',
);
const AdminRulesPage = lazyNamed(
  () => import('../pages/admin/rules/admin-rules-page.tsx'),
  'AdminRulesPage',
);
const AdminFeesPage = lazyNamed(
  () => import('../pages/admin/fees/admin-fees-page.tsx'),
  'AdminFeesPage',
);
const AdminFeeRemindPage = lazyNamed(
  () => import('../pages/admin/fees/admin-fee-remind-page.tsx'),
  'AdminFeeRemindPage',
);
const AdminSettingsPage = lazyNamed(
  () => import('../pages/admin/settings/admin-settings-page.tsx'),
  'AdminSettingsPage',
);
const StudentPortal = lazyNamed(
  () => import('../pages/student/student-portal.tsx'),
  'StudentPortal',
);
const StudentDashboardPage = lazyNamed(
  () => import('../pages/student/student-dashboard-page.tsx'),
  'StudentDashboardPage',
);
const StudentMaterialsPage = lazyNamed(
  () => import('../pages/student/materials/student-materials-page.tsx'),
  'StudentMaterialsPage',
);
const StudentCourseMaterialsPage = lazyNamed(
  () => import('../pages/student/materials/student-materials-page.tsx'),
  'StudentCourseMaterialsPage',
);
const StudentNotificationsPage = lazyNamed(
  () => import('../pages/student/student-notifications-page.tsx'),
  'StudentNotificationsPage',
);
const StudentAttendancePage = lazyNamed(
  () => import('../pages/student/attendance/student-attendance-page.tsx'),
  'StudentAttendancePage',
);
const StudentRulesPage = lazyNamed(
  () => import('../pages/student/rules/student-rules-page.tsx'),
  'StudentRulesPage',
);
const StudentFeesPage = lazyNamed(
  () => import('../pages/student/fees/student-fees-page.tsx'),
  'StudentFeesPage',
);
const StudentPayPage = lazyNamed(
  () => import('../pages/student/fees/student-pay-page.tsx'),
  'StudentPayPage',
);
const StudentProfilePage = lazyNamed(
  () => import('../pages/student/student-profile-page.tsx'),
  'StudentProfilePage',
);
const StudentAppointmentsPage = lazyNamed(
  () => import('../pages/student/student-appointments-page.tsx'),
  'StudentAppointmentsPage',
);
const AccountPage = lazyNamed(() => import('../pages/account/account-page.tsx'), 'AccountPage');
const PortalNotFoundPage = lazyNamed(
  () => import('../pages/portal/portal-not-found-page.tsx'),
  'PortalNotFoundPage',
);

// Sign in, register, forgot password and reset password share the split-screen layout.
const authRoutes: RouteObject = {
  element: suspended(<AuthLayout />),
  errorElement: <RouteErrorPage />,
  children: [
    // Someone already signed in is sent to their portal instead.
    {
      path: 'sign-in',
      element: suspended(
        <GuestOnly>
          <SignInPage />
        </GuestOnly>,
      ),
    },
    {
      path: 'forgot-password',
      element: suspended(
        <GuestOnly>
          <ForgotPasswordPage />
        </GuestOnly>,
      ),
    },
    // Open to everyone: a parent who is signed in for one child may register another.
    // "wide" gives the five-step form a wider column (see AuthLayout).
    { path: 'register', element: suspended(<RegisterPage />), handle: { wide: true } },
    // Open to everyone: a reset link must work even on a device that is signed in.
    { path: 'reset-password/:token', element: suspended(<ResetPasswordPage />) },
  ],
};

// Each portal checks the login and the role itself (see SignedInPortal).
const portalRoutes: RouteObject[] = [
  {
    path: 'admin',
    element: suspended(<AdminPortal />),
    errorElement: <RouteErrorPage />,
    children: [
      { index: true, element: suspended(<AdminDashboardPage />) },
      { path: 'branches', element: suspended(<AdminBranchesPage />) },
      // "new" has no :id, so the same page shows an empty form.
      { path: 'branches/new', element: suspended(<AdminBranchFormPage />) },
      { path: 'branches/:id', element: suspended(<AdminBranchFormPage />) },
      { path: 'courses', element: suspended(<AdminCoursesPage />) },
      { path: 'courses/new', element: suspended(<AdminCourseFormPage />) },
      // The course's own page lists its study material; its details are edited apart.
      { path: 'courses/:id', element: suspended(<AdminCoursePage />) },
      { path: 'courses/:id/edit', element: suspended(<AdminCourseFormPage />) },
      { path: 'registrations', element: suspended(<AdminRegistrationsPage />) },
      { path: 'students', element: suspended(<AdminStudentsPage />) },
      { path: 'students/new', element: suspended(<AdminStudentFormPage />) },
      // A registration that is still waiting opens on this page too.
      { path: 'students/:id', element: suspended(<AdminStudentPage />) },
      { path: 'appointments', element: suspended(<AdminAppointmentsPage />) },
      { path: 'messages', element: suspended(<AdminMessagesPage />) },
      { path: 'notifications', element: suspended(<AdminNotificationsPage />) },
      { path: 'notifications/new', element: suspended(<AdminComposePage />) },
      { path: 'notifications/:id', element: suspended(<AdminNotificationPage />) },
      { path: 'fees', element: suspended(<AdminFeesPage />) },
      { path: 'fees/remind', element: suspended(<AdminFeeRemindPage />) },
      { path: 'attendance', element: suspended(<AdminAttendancePage />) },
      { path: 'rules', element: suspended(<AdminRulesPage />) },
      { path: 'settings', element: suspended(<AdminSettingsPage />) },
      { path: 'account', element: suspended(<AccountPage />) },
      { path: '*', element: suspended(<PortalNotFoundPage />) },
    ],
  },
  {
    path: 'student',
    element: suspended(<StudentPortal />),
    errorElement: <RouteErrorPage />,
    children: [
      { index: true, element: suspended(<StudentDashboardPage />) },
      { path: 'materials', element: suspended(<StudentMaterialsPage />) },
      { path: 'materials/:courseId', element: suspended(<StudentCourseMaterialsPage />) },
      { path: 'fees', element: suspended(<StudentFeesPage />) },
      // The pay screen of one fee. Fee reminders link straight to it.
      { path: 'fees/:id', element: suspended(<StudentPayPage />) },
      { path: 'attendance', element: suspended(<StudentAttendancePage />) },
      { path: 'rules', element: suspended(<StudentRulesPage />) },
      { path: 'notifications', element: suspended(<StudentNotificationsPage />) },
      { path: 'appointments', element: suspended(<StudentAppointmentsPage />) },
      { path: 'profile', element: suspended(<StudentProfilePage />) },
      { path: 'account', element: suspended(<AccountPage />) },
      { path: '*', element: suspended(<PortalNotFoundPage />) },
    ],
  },
];

// The styleguide exists in development only. In a production build this function's
// result is empty, and the bundler leaves the styleguide code out altogether.
function styleguideRoutes(): { inPublicLayout: RouteObject[]; standalone: RouteObject[] } {
  if (!import.meta.env.DEV) {
    return { inPublicLayout: [], standalone: [] };
  }

  // lazy() loads a page's code only when the page is first opened.
  const StyleguidePage = lazy(() => import('../pages/styleguide/styleguide-page.tsx'));
  const PortalDemo = lazy(() => import('../pages/styleguide/portal-demo.tsx'));
  const PortalDemoDashboard = lazy(() =>
    import('../pages/styleguide/portal-demo.tsx').then((module) => ({
      default: module.PortalDemoDashboard,
    })),
  );
  const PortalDemoSection = lazy(() =>
    import('../pages/styleguide/portal-demo.tsx').then((module) => ({
      default: module.PortalDemoSection,
    })),
  );

  return {
    inPublicLayout: [
      {
        path: 'styleguide',
        element: (
          <Suspense fallback={<PageLoader />}>
            <StyleguidePage />
          </Suspense>
        ),
      },
    ],
    standalone: [
      {
        path: 'styleguide/portal',
        element: (
          <Suspense fallback={<PageLoader />}>
            <PortalDemo />
          </Suspense>
        ),
        errorElement: <RouteErrorPage />,
        children: [
          {
            index: true,
            element: (
              <Suspense fallback={<PageLoader />}>
                <PortalDemoDashboard />
              </Suspense>
            ),
          },
          {
            path: ':section',
            element: (
              <Suspense fallback={<PageLoader />}>
                <PortalDemoSection />
              </Suspense>
            ),
          },
        ],
      },
    ],
  };
}

const styleguide = styleguideRoutes();

export const router = createBrowserRouter([
  {
    element: <PublicLayout />,
    errorElement: <RouteErrorPage />,
    children: [
      { index: true, element: <HomePage /> },
      // These four are small shells that come with the first download: each shows its
      // heading at once and loads the rest of its page itself.
      { path: 'about', element: <AboutPage /> },
      { path: 'contact', element: <ContactPage /> },
      { path: 'book', element: <BookPage /> },
      // The private link in a booking email. Open to everyone who holds the link.
      { path: 'appointments/manage/:token', element: publicPage(<ManageAppointmentPage />) },
      {
        path: 'centers',
        element: <CentersLayout />,
        // One page as far as the page transition goes; see CentersLayout.
        handle: { transitionKey: 'centers' },
        children: [
          { index: true, element: <CentersPage /> },
          { path: ':slug', element: <BranchPage /> },
        ],
      },
      ...styleguide.inPublicLayout,
      // Any address without a page gets the designed 404.
      { path: '*', element: <NotFoundPage /> },
    ],
  },
  // Where the installed app opens: it sends each person to the right place.
  { path: 'start', element: <StartPage />, errorElement: <RouteErrorPage /> },
  authRoutes,
  ...portalRoutes,
  ...styleguide.standalone,
]);
