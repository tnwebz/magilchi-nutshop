import postgres from "https://deno.land/x/postgresjs@v3.4.4/mod.js";

Deno.serve(async (req) => {
  const authHeader = req.headers.get('Authorization');
  if (!authHeader?.includes(Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '')) {
    return new Response('Unauthorized', { status: 401 });
  }
  
  const sql = postgres(Deno.env.get('DATABASE_URL') || '', { max: 1 });
  
  try {
    // Test connection
    const result = await sql`SELECT current_database()`;
    return Response.json({ ok: true, db: result[0].current_database });
  } catch (err) {
    return Response.json({ error: String(err) }, { status: 500 });
  } finally {
    await sql.end();
  }
});
