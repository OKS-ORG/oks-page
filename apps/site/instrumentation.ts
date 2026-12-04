// Runs once when the server starts: migrations, background jobs and the scheduler. Each failing request is logged as one
// line of JSON (step 286).
export { register, onRequestError } from "oks-page/instrumentation";
