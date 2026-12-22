# Sale Scout

Tracks sales on the exact products you buy, at the stores you pick. Each product shows its best price, a "Buy now" flag when it hits your target, every store's price, and its price history.

The app is in `index.html`. There is nothing to install or build.

## Put it online with GitHub Pages

1. Open Settings, then Pages.
2. Under "Build and deployment", choose "Deploy from a branch", then `main` and `/ (root)`, and save.
3. After a minute or two, the page is at `https://YOUR-USERNAME.github.io/sale-scout/`.

On an iPad or iPhone, open that address in Safari and choose Share, then Add to Home Screen.

## Where your list is kept

Products, stores and prices are stored in the browser on each device. They are not in this repository and do not sync between devices.

To move your list, choose "Move my list" at the bottom of the page, then "Copy my list". In the other copy, choose "Move my list", paste, and choose "Add this list".

## Prices

There are three ways to get prices:

- **Add a price** in a product's details, for one you saw in the store or an ad.
- **Look at** links, which open a store's own page for the product.
- **Check prices**, which searches the web. This needs the one-time setup below.

Web prices can be undated or from another location, so check the shelf tag before stocking up.

## Turn on Check prices and Find stores

These need a small helper of your own (`worker.js`) on a free Cloudflare Worker, with your own Claude API key. The key stays in Cloudflare and never goes in the app or this repository. Anthropic charges your key for each search, so set a monthly spending limit.

Choose "Price lookup setup" at the bottom of the page and follow the steps. The Worker needs two secrets:

- `ANTHROPIC_API_KEY`: your key
- `APP_PASSCODE`: a passcode you make up and also type into the app

Optional: set `ALLOWED_ORIGIN` to your page's address, such as `https://YOUR-USERNAME.github.io`, so only your page can use the helper from a browser.

## The version hosted in Claude

The same file also runs in Claude, where it syncs between devices, searches without a helper, and has a weekly price check with alerts. The two versions keep separate lists.

## Use it offline

Open the app once while connected and wait for "Ready to open offline" at the bottom of the page. The offline copy is handled by `sw.js`. After changing an icon or the manifest, raise the number in `CACHE` there.
