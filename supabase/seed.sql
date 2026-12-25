-- For the local database only: where to reach the send-messages function, and its key.
select vault.create_secret('http://kong:8000/functions/v1/send-messages', 'send_messages_url');
select vault.create_secret('local-only', 'send_messages_key');
select vault.create_secret('http://kong:8000/functions/v1/run-payments', 'run_payments_url');
select vault.create_secret('http://kong:8000/functions/v1/clean-up', 'clean_up_url');
-- Texts go to the stand-in that npm run e2e starts.
update private.offer_settings set sms_ready = true;
