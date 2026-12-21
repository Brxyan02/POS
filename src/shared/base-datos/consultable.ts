import type pg from "pg";

export type Consultable = pg.Pool | pg.PoolClient;
