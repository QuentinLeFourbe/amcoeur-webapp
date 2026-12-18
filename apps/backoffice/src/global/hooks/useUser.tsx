import { useQuery } from "@tanstack/react-query";
import { useEffect } from "react";

import router from "../../routes";
import { getCurrentUser } from "../api/users";
import { checkUserPermissions } from "../utils/user";

export const useCurrentUser = () => {
  const query = useQuery({
    queryKey: ["currentUser"],
    queryFn: getCurrentUser,
    retry: false,
  });

  const currentUser = query.data?.data ?? undefined;

  useEffect(() => {
    if (currentUser && checkUserPermissions(currentUser, ["inactive"])) {
      void router.navigate("/inactive", { replace: true });
    }
  }, [currentUser]);

  return { currentUser, ...query };
};
