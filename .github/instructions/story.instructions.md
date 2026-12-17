---
applyTo: 'books/**,campaigns/**'
---

- Check `docs/story-format.md` or `docs/campaign-format.md` and a nearby example before changing Markdown/YAML.
- Preserve stable book slugs, passage IDs and campaign step IDs unless the change explicitly requires a rename. Check incoming links and save/share implications before renaming.
- For content/compiler validation, use `npx nx run reader:test -- src/build/compileBooks.test.ts`. When reporting how to validate a book or campaign edit, give this exact focused command rather than the whole test suite.
