---
applyTo: 'books/**,campaigns/**'
---

- Check `docs/story-format.md` or `docs/campaign-format.md` and a nearby example before changing Markdown/YAML.
- Preserve stable book slugs, passage IDs and campaign step IDs unless the change explicitly requires a rename. Check incoming links and save/share implications before renaming.
- For content/compiler validation, run `npx nx run reader:test -- src/build/compileBooks.test.ts`.
