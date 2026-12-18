import { createBrowserRouter, RouteObject } from "react-router";

import AdoptionDetails from "./adoptions/pages/AdoptionDetails";
import AdoptionsDashboard from "./adoptions/pages/AdoptionsDashboard";
import CreateAdoption from "./adoptions/pages/CreateAdoption";
import UpdateAdoption from "./adoptions/pages/UpdateAdoption";
import AnswersDashboard from "./answers/pages/AnswersDashboard";
import ViewAnswer from "./answers/pages/ViewAnswer";
import CreatePage from "./contentPages/pages/CreatePage";
import HomePageManagement from "./contentPages/pages/HomePageManagement";
import ManagePage from "./contentPages/pages/ManagePage";
import ManagePages from "./contentPages/pages/ManagePages";
import EmailingLayout from "./emailing/components/EmailingLayout";
import CampaignsHistoryPage from "./emailing/pages/CampaignsHistoryPage";
import ContactsDashboard from "./emailing/pages/ContactsDashboard";
import CreateCampaign from "./emailing/pages/CreateCampaign";
import EmailingDashboard from "./emailing/pages/EmailingDashboard";
import OvhSubscribersPage from "./emailing/pages/OvhSubscribersPage";
import UnsubscribesPage from "./emailing/pages/UnsubscribesPage";
import CreateForm from "./forms/pages/CreateForm";
import FormsDashboard from "./forms/pages/FormsDashboard";
import FormsManagement from "./forms/pages/FormsManagement";
import UpdateForm from "./forms/pages/UpdateForm";
import PageContainer from "./global/components/template/PageContainer/PageContainer";
import RouterHydrateFallback from "./global/components/template/RouterHydrateFallback/RouterHydrateFallback";
import StaticPageContainer from "./global/components/template/StaticPageContainer/StaticPageContainer";
import InactiveAccount from "./global/pages/InactiveAccount";
import Index from "./global/pages/Index";
import Login from "./global/pages/Login";
import LoginRedirect from "./global/pages/LoginRedirect";
import NotFound from "./global/pages/NotFound";
import {
  userMustBeAuthedLoader,
  userMustNotBeAuthedLoader,
} from "./global/utils/auth";
import ManageUsers from "./users/pages/ManageUsers";

const authRoutes: RouteObject[] = [
  {
    path: "login",
    element: <Login />,
    loader: userMustNotBeAuthedLoader,
  },
  {
    path: "login/redirect",
    element: <LoginRedirect />,
  },
];

const commonRoutes = [
  {
    path: "",
    element: <Index />,
  },
  { path: "inactive", element: <InactiveAccount /> },
  {
    path: "*",
    element: <NotFound />,
  },
];

const pagesRoutes = {
  path: "pages",
  children: [
    { path: "creer", element: <CreatePage /> },
    { path: "page-accueil", element: <HomePageManagement /> },
    {
      path: ":id",
      element: <ManagePage />,
    },
    {
      path: "",
      element: <ManagePages />,
    },
  ],
};

const formsRoutes = {
  path: "formulaires",
  children: [
    {
      path: "*",
      element: <FormsDashboard />,
      children: [
        {
          path: "*",
          element: <FormsManagement />,
        },
        { path: "reponses/:formId", element: <AnswersDashboard /> },
      ],
    },
    { path: "creer", element: <CreateForm /> },
    { path: "modifier/:id", element: <UpdateForm /> },
    { path: "reponses/:formId/:answerId", element: <ViewAnswer /> },
  ],
};

const adoptionsRoutes = {
  path: "adoptions",
  children: [
    { path: "creer", element: <CreateAdoption /> },
    { path: "modifier/:id", element: <UpdateAdoption /> },
    { path: ":id", element: <AdoptionDetails /> },
    {
      path: "",
      element: <AdoptionsDashboard />,
    },
  ],
};

const usersRoutes = {
  path: "users",
  element: <ManageUsers />,
};

const emailingRoutes = {
  path: "emailing",
  children: [
    {
      element: <EmailingLayout />,
      children: [
        { index: true, element: <EmailingDashboard /> },
        { path: "ovh", element: <OvhSubscribersPage /> },
        { path: "contacts", element: <ContactsDashboard /> },
        { path: "desinscrits", element: <UnsubscribesPage /> },
        { path: "campagnes", element: <CampaignsHistoryPage /> },
      ],
    },
    { path: "composer", element: <CreateCampaign /> },
  ],
};

const appRoutes: RouteObject[] = [
  {
    HydrateFallback: RouterHydrateFallback,
    children: [
      {
        element: <StaticPageContainer />,
        children: authRoutes,
      },
      {
        element: <PageContainer />,
        loader: userMustBeAuthedLoader,
        children: [
          adoptionsRoutes,
          pagesRoutes,
          formsRoutes,
          usersRoutes,
          emailingRoutes,
          ...commonRoutes,
        ],
      },
    ],
  },
];

const router = createBrowserRouter(appRoutes);
export default router;
