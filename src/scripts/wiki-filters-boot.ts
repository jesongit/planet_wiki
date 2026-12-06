import { all } from "./journal";
import { catalogCards, initCatalogActions } from "./entry-actions";
import { initCatalogFilters } from "./catalog-filters";
import { filters } from "./filters";

initCatalogActions();
all("[data-filters]").forEach((root) => {
  if (catalogCards) initCatalogFilters(root);
  else filters(root);
});
