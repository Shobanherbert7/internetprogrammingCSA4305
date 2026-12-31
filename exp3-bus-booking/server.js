const { createApp } = require('./app');

const PORT = Number(process.env.PORT || 3003);
const app = createApp();
app.listen(PORT, () => {
  console.log(`Experiment 3 (Online Bus Ticket Booking) running at http://localhost:${PORT}`);
});
