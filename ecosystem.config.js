// PM2 config para deploy en Hetzner VPS
module.exports = {
  apps: [
    {
      name: 'leadflow-api',
      script: 'dist/main.js',
      instances: 1,
      autorestart: true,
      watch: false,
      max_memory_restart: '512M',
      env: {
        NODE_ENV: 'production',
        PORT: 3001,
      },
    },
  ],
};
