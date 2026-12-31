const { createApp } = require('./app');

const PORT = Number(process.env.PORT || 3002);
const app = createApp();
app.listen(PORT, () => {
  console.log(`Experiment 2 (Online Hotel Room Booking) running at http://localhost:${PORT}`);
});
