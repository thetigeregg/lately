# Lately

A private iPhone app for keeping up with friends and family: who to reach out to, and what's going on in their lives.

- [What it does](SPEC.md)
- [How it's built](docs/ARCHITECTURE.md)

Personal project; not intended for release.

## Development

Needs the Node version in `.nvmrc`, and Xcode for the iOS app.

```bash
npm install
npm start          # browser, http://localhost:4200
npm run sync:ios   # copy the web build into the Xcode project
npm run open:ios   # run the App DEV scheme
```

Checks: `npm run lint`, `npm run test`, `npm run test:scripts`, `npm run build`.
