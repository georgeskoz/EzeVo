-- EzeVo keeps 25% of the price before tax in every city, decided 2026-12-25. Bookings already made,
-- and the repeat visits that follow from them, keep the share they were made with.
update public.settings set value = 2500 where category_id = 'home_cleaning' and key = 'commission';
