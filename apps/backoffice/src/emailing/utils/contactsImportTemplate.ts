export const CONTACTS_IMPORT_TEMPLATE_FILENAME = "modele_import_contacts.csv";

export const CONTACTS_IMPORT_TEMPLATE_HEADERS = [
  "nom",
  "prenom",
  "email",
  "telephone",
  "code_postal",
  "ville",
  "adresse",
] as const;

export const CONTACTS_IMPORT_TEMPLATE_EXAMPLE_ROW = [
  "Dupont",
  "Marie",
  "marie.dupont@exemple.fr",
  "0601020304",
  "40000",
  "Mont-de-Marsan",
  "12 rue des Pins",
] as const;

/**
 * Generates a UTF-8 (with BOM for Excel compatibility) semicolon-delimited CSV template
 * with standard headers and a ready-to-replace example row.
 */
export const buildContactsImportTemplateCsv = (): string => {
  const headerLine = CONTACTS_IMPORT_TEMPLATE_HEADERS.join(";");
  const exampleLine = CONTACTS_IMPORT_TEMPLATE_EXAMPLE_ROW.join(";");
  return `\uFEFF${headerLine}\r\n${exampleLine}\r\n`;
};

/**
 * Triggers a browser download of `modele_import_contacts.csv`.
 */
export const downloadContactsImportTemplate = (): void => {
  const csvContent = buildContactsImportTemplateCsv();
  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  const url = window.URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.setAttribute("download", CONTACTS_IMPORT_TEMPLATE_FILENAME);
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.URL.revokeObjectURL(url);
};
