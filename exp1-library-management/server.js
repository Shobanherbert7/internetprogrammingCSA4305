const { createApp } = require('./app');

const PORT = Number(process.env.PORT || 3001);
const app = createApp();
app.listen(PORT, () => {
  console.log(`Experiment 1 (Library Management System) running at http://localhost:${PORT}`);
});
