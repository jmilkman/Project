# Jordan Mielke's portfolio

The site at <https://jmilkman.github.io/Project/>: plain HTML, CSS and JavaScript, served by GitHub Pages from `main`.

| Path | What it is |
| --- | --- |
| `index.html`, `About.html`, `Projects.html` | Home, Skills and Projects |
| `Projects/<name>/` | One folder per project page |
| `Projects/guessthesong-api/` | Cloudflare Worker behind Guess The Song |
| `Main/` | Shared images, the mobile menu and the compiled stylesheets |
| `styles/` | Tailwind settings the stylesheets are built from |

## Run it

```bash
python3 -m http.server 8080
```

Then open <http://localhost:8080>.

## Change it

- **New Tailwind class:** run `npm install` once, then `npm run build:css`, and commit the changes in `Main/css/`.
- **New icon:** pages only download the [Material Symbols](https://fonts.google.com/icons) they use. Add the
  icon's name to the `icon_names` list in the page's `<head>`, in alphabetical order. A missing icon shows up as its name.
