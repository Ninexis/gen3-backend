const esbuild = require('esbuild');
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const dist = path.join(__dirname, 'dist');

// Clean dist directory
if (fs.existsSync(dist)) {
  fs.rmSync(dist, { recursive: true });
}
fs.mkdirSync(dist, { recursive: true });

// Build with esbuild
esbuild.build({
  entryPoints: ['src/index.ts'],
  bundle: true,
  platform: 'node',
  target: 'node20',
  outfile: 'dist/index.js',
  external: ['@aws-sdk/*'],
  sourcemap: true,
  minify: true,
}).then(() => {
  console.log('✓ Build complete');
  
  // Create zip file
  console.log('→ Creating lambda.zip...');
  const zipPath = path.join(dist, 'lambda.zip');
  
  try {
    execSync(`cd ${dist} && zip -q lambda.zip index.js index.js.map`, { stdio: 'inherit' });
    console.log('✓ lambda.zip created');
    
    const stats = fs.statSync(zipPath);
    console.log(`  Size: ${(stats.size / 1024).toFixed(2)} KB`);
  } catch (error) {
    console.error('Error creating zip:', error.message);
    process.exit(1);
  }
}).catch((error) => {
  console.error('Build failed:', error);
  process.exit(1);
});
