// Wrangler bundles .sql files as strings by default.
declare module '*.sql' {
  const sql: string;
  export default sql;
}
