# CSA4305 Internet Programming Lab Experiments (1 – 5)

Full-stack responsive web applications built with **Node.js**, **Express**, **SQLite (`node:sqlite`)**, and **HTML5 / CSS3 / Vanilla JavaScript**.

## Quick Start

```bash
npm install
npm start
```

Open the unified Lab Hub at **http://localhost:3000** (or run any experiment standalone):

| # | Experiment | Folder | Hub URL | Standalone Command & Port |
|---|---|---|---|---|
| 1 | Local & College Library Management | `exp1-library-management` | `/exp1/` | `npm run exp1` (`3001`) |
| 2 | Online Hotel Room Booking | `exp2-hotel-booking` | `/exp2/` | `npm run exp2` (`3002`) |
| 3 | Online Bus Ticket Booking | `exp3-bus-booking` | `/exp3/` | `npm run exp3` (`3003`) |
| 4 | Online Train Reservation | `exp4-train-reservation` | `/exp4/` | `npm run exp4` (`3004`) |
| 5 | Online Flight Reservation | `exp5-flight-reservation` | `/exp5/` | `npm run exp5` (`3005`) |

## Demo Credentials

- **Exp 1 (Library):** Admin `librarian@college.edu` / `Admin@123` | Student `arjun@college.edu` / `Student@123`
- **Exp 2 (Hotel):** Admin `admin@grandhotel.com` / `Admin@123` | Guest `karthik@example.com` / `User@123`
- **Exp 3 (Bus):** Admin `admin@expressbus.in` / `Admin@123` | User `divya@example.com` / `User@123`
- **Exp 4 (Train):** Admin `admin@irctc-lab.in` / `Admin@123` | Passenger `suresh@example.com` / `User@123`
- **Exp 5 (Flight):** Admin `admin@skyway.aero` / `Admin@123` | User `ananya@example.com` / `User@123`

## Verification

Run the automated end-to-end API test suite across all 5 applications:

```bash
node test_all.js
```
