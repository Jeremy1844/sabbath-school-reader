### Sabbath School Reader

Install the locked build dependencies and run the tests:

```sh
npm ci --ignore-scripts
npm test
```

Create the deployable reader artifact with the full source commit SHA:

```sh
npm run build -- --source-sha "$(git rev-parse HEAD)" --output dist
sha256sum --check dist/sabbath-school-reader-latest.zip.sha256
```

The ZIP contains only `index.html`, `css/`, `fonts/`, `js/`, and its
source-bound `reader-manifest.json`. The external manifest and checksum are
written alongside the ZIP. Building twice from the same source produces
identical bytes.
