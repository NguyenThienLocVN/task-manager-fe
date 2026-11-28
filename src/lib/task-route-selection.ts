type Route = Record<string, unknown>;

type RouteSelection = {
  routeId: string;
  matches: number;
};

function routeText(value: unknown): string {
  return typeof value === "string" || typeof value === "number" ? String(value) : "";
}

export function automaticTaskRoute(
  routes: Route[],
  options: { isDepartmentLeader: boolean; departmentId: string; userId: string },
): RouteSelection {
  const matches = routes.filter((route) => {
    if (!routeText(route.id)) return false;
    if (options.isDepartmentLeader) {
      return Boolean(options.departmentId) &&
        routeText(route.departmentId ?? route.department_id) === options.departmentId;
    }
    return Boolean(options.userId) &&
      routeText(route.responsibleUserId ?? route.responsible_user_id) === options.userId;
  });
  return { routeId: matches.length === 1 ? routeText(matches[0].id) : "", matches: matches.length };
}

export function selectTaskRoute(
  routes: Route[],
  options: {
    canChoose: boolean;
    selectedRouteId: string;
    isDepartmentLeader: boolean;
    departmentId: string;
    userId: string;
  },
): RouteSelection {
  if (!options.canChoose) return automaticTaskRoute(routes, options);
  return {
    routeId: routes.some((route) => routeText(route.id) === options.selectedRouteId)
      ? options.selectedRouteId
      : "",
    matches: 0,
  };
}
