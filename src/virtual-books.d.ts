declare module 'virtual:books' {
  const books: import('./engine/types').BookDef[];
  export default books;
}
