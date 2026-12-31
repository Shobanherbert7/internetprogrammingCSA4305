const { createApp } = require('./app');

const PORT = Number(process.env.PORT || 3004);
const app = createApp();
app.listen(PORT, () => {
  console.log(`Experiment 4 (Online Train Reservation) running at http://localhost:${PORT}`);
});
