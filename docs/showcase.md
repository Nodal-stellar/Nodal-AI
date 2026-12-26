---
title: Built with Nodal
---

<script setup>
import { data as entries } from "./data/showcase.data";
</script>

# Built with Nodal

Projects, demos and examples built on Nodal AI. The first entries are
first-party projects from this repository; community submissions are added as
they come in.

<div v-for="entry in entries" :key="entry.name" class="showcase-entry">

<h2>{{ entry.name }}</h2>

<img v-if="entry.screenshot" :src="entry.screenshot" :alt="entry.name + ' screenshot'" style="max-width: 100%; border-radius: 8px" />

<p>{{ entry.description }}</p>

<p>
  <template v-for="(link, i) in entry.links" :key="link.url">
    <a :href="link.url">{{ link.label }}</a><span v-if="i < entry.links.length - 1"> · </span>
  </template>
</p>

<p v-if="entry.tags && entry.tags.length"><small>{{ entry.tags.join(", ") }}</small></p>

</div>

## Add your project

1. Open the
   [**Built with Nodal** issue form](https://github.com/Nodal-stellar/Nodal-AI/issues/new?template=built_with_nodal.yml)
   with the project name, a link, a short description, tags and optionally a
   screenshot.
2. A maintainer checks that the link works and the description is accurate,
   then adds an entry to [`docs/data/showcase.yaml`](https://github.com/Nodal-stellar/Nodal-AI/blob/main/docs/data/showcase.yaml)
   and closes the issue.
3. If you prefer, open a pull request that adds the entry yourself, using the
   fields documented at the top of that file. Put a screenshot, if any, in
   `docs/public/showcase/`.

Entries must be public, accurate and safe to share (no secrets, keys or private
URLs). Entries that stop working or no longer use Nodal AI are removed.
