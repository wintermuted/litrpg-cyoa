declare module 'virtual:books' {
  const books: import('@litrpg-cyoa/engine').BookDef[];
  export default books;
}

declare module 'virtual:campaigns' {
  const campaigns: import('@litrpg-cyoa/engine').CampaignDef[];
  export default campaigns;
}

declare module 'virtual:bestiary' {
  const stockEnemies: import('@litrpg-cyoa/engine').StockEnemy[];
  export default stockEnemies;
}
