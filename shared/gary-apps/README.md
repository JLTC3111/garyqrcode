# Shared Gary apps menu

Customer Connect loads this menu from Gary Home at `https://www.garyhome.vn/shared/gary-apps/v1/manifest.json`. The sites, text, component and styles are kept only in Gary Home's `shared/gary-apps/`. Publishing Gary Home updates the menu here too.

- **What is here:** `client.js` and `client.d.ts`, the loader, copied from Gary Home. It loads the current release, checks for a newer one every 5 minutes and when someone returns to the tab, and never replaces the menu while it is open or selected. Copy it again if Gary Home changes it.
- **Where it is used:** `components/service-apps.tsx` exports `CustomerServiceAppsMenu`, which follows the form's language. It leaves out `currentApp` because this is a separate site, so every link opens its own site in a new tab.
- **If it can't load:** the header keeps one link to Gary Home's services page, and the loader tries again. If a later update fails, the menu that already works stays.
- **Colours:** `app/quick-feedback.css` sets the menu's colours for light and dark, the button's size and the place of the panel on small screens. If Gary Home adds a `--gary-app-` colour, set it there too.

Gary Home must let other sites read these files. On Netlify that is the `/shared/gary-apps/v1/*` rule in Gary Home's `netlify.toml`. Use the `www` address, because `garyhome.vn` redirects and a browser blocks that redirect here.

The loader sends no account details, form answers or cookies. It needs no database update or environment variable.
