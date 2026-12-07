-- Ten fresh, made-up leads for recording the demo video and the before/after timing test.
-- Paste into the Supabase SQL editor once. Safe to run on top of seed.sql: it only adds leads.
-- First names don't repeat the seed leads, so the MCP server can find each one by name.

insert into public.leads (first_name, last_name, company, phone, email) values
  ('Kendall', 'Ashby',    'Summit Ridge Interiors', '555-0111', 'kendall@summitridge.example'),
  ('Logan',   'Pereira',  'Millcreek Design Co.',   '555-0112', 'logan@millcreek.example'),
  ('Marlow',  'Chen',     'Bluebird Home Studio',   '555-0113', 'marlow@bluebird.example'),
  ('Nico',    'Halvorsen','Copperleaf Builders',    '555-0114', 'nico@copperleaf.example'),
  ('Oakley',  'Reyes',    'Saltgrass Interiors',    '555-0115', 'oakley@saltgrass.example'),
  ('Parker',  'Whitlock', 'Aspen Row Design',       '555-0116', 'parker@aspenrow.example'),
  ('Quinn',   'Delgado',  'Highland Hearth Homes',  '555-0117', 'quinn@highlandhearth.example'),
  ('Reese',   'Oyelaran', 'Cottonwood Lane Studio', '555-0118', 'reese@cottonwoodlane.example'),
  ('Sawyer',  'Lindgren', 'Riverbend Renovations',  '555-0119', 'sawyer@riverbend.example'),
  ('Tatum',   'Morales',  'Lone Peak Living',       '555-0120', 'tatum@lonepeak.example');
