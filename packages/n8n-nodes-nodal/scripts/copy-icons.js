// Copy node icons next to the compiled node files (tsc only emits .js).
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
for (const dir of ['nodes/Nodal']) {
  for (const file of fs.readdirSync(path.join(root, dir))) {
    if (file.endsWith('.svg') || file.endsWith('.png')) {
      fs.mkdirSync(path.join(root, 'dist', dir), { recursive: true });
      fs.copyFileSync(path.join(root, dir, file), path.join(root, 'dist', dir, file));
    }
  }
}
