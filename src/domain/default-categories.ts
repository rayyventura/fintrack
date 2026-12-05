export interface LocalizedName {
  pt: string;
  en: string;
}

export const DEFAULT_CATEGORIES: { name: LocalizedName; kind: "income" | "expense"; color: string; children?: LocalizedName[] }[] = [
  {
    name: { pt: "Casa", en: "Housing" },
    kind: "expense",
    color: "#6C5CE7",
    children: [
      { pt: "Aluguel", en: "Rent" },
      { pt: "Contas da casa", en: "Utilities" },
      { pt: "Internet e celular", en: "Internet & phone" },
    ],
  },
  { name: { pt: "Mercado", en: "Groceries" }, kind: "expense", color: "#00B894" },
  {
    name: { pt: "Comer fora", en: "Eating out" },
    kind: "expense",
    color: "#E17055",
    children: [
      { pt: "Restaurantes", en: "Restaurants" },
      { pt: "Café", en: "Coffee" },
      { pt: "Entregas", en: "Delivery" },
    ],
  },
  {
    name: { pt: "Transportes", en: "Transport" },
    kind: "expense",
    color: "#0984E3",
    children: [
      { pt: "Transportes públicos", en: "Public transport" },
      { pt: "Táxi e apps de transporte", en: "Taxi & rides" },
      { pt: "Combustível", en: "Fuel" },
    ],
  },
  { name: { pt: "Compras", en: "Shopping" }, kind: "expense", color: "#FD79A8" },
  {
    name: { pt: "Saúde", en: "Health" },
    kind: "expense",
    color: "#D63031",
    children: [
      { pt: "Farmácia", en: "Pharmacy" },
      { pt: "Academia", en: "Gym" },
    ],
  },
  { name: { pt: "Assinaturas", en: "Subscriptions" }, kind: "expense", color: "#A29BFE" },
  { name: { pt: "Lazer", en: "Entertainment" }, kind: "expense", color: "#FDCB6E" },
  { name: { pt: "Viagens", en: "Travel" }, kind: "expense", color: "#00CEC9" },
  { name: { pt: "Educação", en: "Education" }, kind: "expense", color: "#74B9FF" },
  { name: { pt: "Taxas e impostos", en: "Fees & taxes" }, kind: "expense", color: "#636E72" },
  { name: { pt: "Outras despesas", en: "Other expenses" }, kind: "expense", color: "#B2BEC3" },
  { name: { pt: "Salário", en: "Salary" }, kind: "income", color: "#00B894" },
  { name: { pt: "Freelance", en: "Freelance" }, kind: "income", color: "#55EFC4" },
  { name: { pt: "Juros e dividendos", en: "Interest & dividends" }, kind: "income", color: "#81ECEC" },
  { name: { pt: "Outras receitas", en: "Other income" }, kind: "income", color: "#B2BEC3" },
];

/** Every default name, as pairs, for renaming untouched defaults into another language. */
export function defaultNamePairs(): LocalizedName[] {
  return DEFAULT_CATEGORIES.flatMap((c) => [c.name, ...(c.children ?? [])]);
}
