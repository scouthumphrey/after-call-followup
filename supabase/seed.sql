-- Demo data only. Every lead here is made up; no real company data goes in this app.
-- Paste into the Supabase SQL editor after the migration.

insert into public.templates (channel, subject, body) values
  ('text', null,
   'Hi {first_name}, this is the outbound team following up on my call. Sorry I missed you! If staffing help would be useful this season, you can grab a quick call here: https://example.com/book'),
  ('email', 'Quick follow-up on my call',
   E'Hi {first_name},\n\nI just tried giving you a call about staffing for your upcoming projects. If you have 15 minutes this week, you can pick a time that works here: https://example.com/book\n\nThanks,\nThe outbound team');

insert into public.leads (first_name, last_name, company, phone, email) values
  ('Avery',   'Lindqvist', 'Granite Peak Interiors', '555-0101', 'avery@granitepeak.example'),
  ('Blake',   'Moreno',    'Juniper & Oak Design',   '555-0102', 'blake@juniperoak.example'),
  ('Casey',   'Thorne',    'Silverline Studio',      '555-0103', 'casey@silverline.example'),
  ('Dana',    'Okafor',    'Red Butte Homes',        '555-0104', 'dana@redbutte.example'),
  ('Emery',   'Castillo',  'Wasatch Loft Co.',       '555-0105', 'emery@wasatchloft.example'),
  ('Finley',  'Park',      'Cedar Row Design',       '555-0106', 'finley@cedarrow.example'),
  ('Gray',    'Albright',  'Alpine Hearth Interiors','555-0107', 'gray@alpinehearth.example'),
  ('Harper',  'Nguyen',    'Bonneville Build',       '555-0108', 'harper@bonneville.example'),
  ('Indy',    'Sorensen',  'Sage & Stone',           '555-0109', 'indy@sagestone.example'),
  ('Jules',   'Bennett',   'Canyon Light Design',    '555-0110', 'jules@canyonlight.example');

-- One lead who already asked not to be contacted, for the demo refusal.
update public.leads set status = 'do_not_contact' where first_name = 'Gray';
