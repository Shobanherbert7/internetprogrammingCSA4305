const { createApp } = require('./app');

const PORT = Number(process.env.PORT || 3005);
const app = createApp();
app.listen(PORT, () => {
  console.log(`Experiment 5 (Online Flight Reservation) running at http://localhost:${PORT}`);
});
