import { UserClientData } from "@amcoeur/types";
import axios from "axios";

export const logoutRequest = () => axios.post("/api/auth/logout");

export const getCurrentUser = () =>
  axios.get<UserClientData>("/api/users/current");
