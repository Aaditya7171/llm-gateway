CREATE TABLE IF NOT EXISTS users (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name text NOT NULL CHECK (btrim(name) <> ''),
  email text NOT NULL UNIQUE CHECK (btrim(email) <> ''),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS gateway_keys (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id integer NOT NULL REFERENCES users(id),
  name text NOT NULL CHECK (btrim(name) <> ''),
  key_hash text NOT NULL UNIQUE CHECK (btrim(key_hash) <> ''),
  request_limit integer NOT NULL CHECK (request_limit > 0),
  used_requests integer NOT NULL DEFAULT 0 CHECK (used_requests BETWEEN 0 AND request_limit),
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS gateway_keys_user_id_idx ON gateway_keys (user_id);

CREATE TABLE IF NOT EXISTS gateway_usage (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  key_id integer NOT NULL REFERENCES gateway_keys(id),
  model text NOT NULL CHECK (btrim(model) <> ''),
  input_tokens integer CHECK (input_tokens >= 0),
  output_tokens integer CHECK (output_tokens >= 0),
  estimated_usd numeric(16,8) CHECK (estimated_usd >= 0 AND estimated_usd <> 'NaN'),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'success', 'failed', 'timeout')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS gateway_usage_key_id_idx ON gateway_usage (key_id);
