# Fazwalrus Android Releases

Unofficial Android ROM downloads and release notes.

- [Android Releases Hub](https://fazwalrus.github.io/android-releases/)
- [Moto Z4 (foles): downloads, install notes, and all source trees](https://fazwalrus.github.io/android-releases/devices/foles/)
- [GitHub release history](https://github.com/Fazwalrus/android-releases/releases)

The hub shows published GitHub release assets. ROM ZIPs are attached to releases, not committed to the repository. Each device keeps its own source trees.

## Visual website editor

The visual editor previews homepage and Foles copy, links, and install steps. It does not manage release assets. Previewing does not write to GitHub. With only your browser and existing GitHub sign-in, use **Copy changes** and **Open file on GitHub**, replace the file contents, then commit to a new branch and open a draft pull request. Merging that pull request updates the public site.

To preview locally without signing in, run `python3 -m http.server --bind 127.0.0.1 8765` from an **exported copy of the public site files**, then open `http://127.0.0.1:8765/edit/`. For owner-only GitHub saving and hosted setup, see the [editor backend instructions](backend/README.md).
