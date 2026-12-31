const express = require('express');
const path = require('node:path');

const { createApp: createExp1 } = require('./exp1-library-management/app');
const { createApp: createExp2 } = require('./exp2-hotel-booking/app');
const { createApp: createExp3 } = require('./exp3-bus-booking/app');
const { createApp: createExp4 } = require('./exp4-train-reservation/app');
const { createApp: createExp5 } = require('./exp5-flight-reservation/app');

const PORT = Number(process.env.PORT || 3000);
const app = express();

app.use('/shared', express.static(path.join(__dirname, 'shared')));
app.use(express.static(path.join(__dirname, 'public')));

const mounts = [
  ['/exp1', createExp1()],
  ['/exp2', createExp2()],
  ['/exp3', createExp3()],
  ['/exp4', createExp4()],
  ['/exp5', createExp5()],
];

for (const [prefix, subApp] of mounts) {
  app.use((req, res, next) => {
    if (req.path === prefix) {
      return res.redirect(301, prefix + '/');
    }
    next();
  });
  app.use(prefix, subApp);
}

app.listen(PORT, () => {
  console.log(`CSA4305 Internet Programming Lab Hub running at http://localhost:${PORT}`);
  console.log(`  Exp 1 (Library): http://localhost:${PORT}/exp1/`);
  console.log(`  Exp 2 (Hotel):   http://localhost:${PORT}/exp2/`);
  console.log(`  Exp 3 (Bus):     http://localhost:${PORT}/exp3/`);
  console.log(`  Exp 4 (Train):   http://localhost:${PORT}/exp4/`);
  console.log(`  Exp 5 (Flight):  http://localhost:${PORT}/exp5/`);
});
