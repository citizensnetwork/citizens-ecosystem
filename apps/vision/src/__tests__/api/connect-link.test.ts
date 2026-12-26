import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

// "Do I own this organisation?" is asked of Connect's own function (migration 229), which answers for the signed-in person.
const rpc = vi.fn();
const mockSupabase = {
  schema: vi.fn(() => ({ rpc })),
  auth: { getUser: vi.fn() },
  from: vi.fn(),
};

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(() => Promise.resolve(mockSupabase)),
}));

vi.mock('@/lib/connect/api', async (orig) => {
  const actual = await orig<typeof import('@/lib/connect/api')>();
  return {
    ...actual,
    connectApi: { ...actual.connectApi, getContributor: vi.fn() },
  };
});

const { connectApi, ConnectApiError } = await import('@/lib/connect/api');
const getContributor = connectApi.getContributor as ReturnType<typeof vi.fn>;
const { POST } = await import('@/app/api/connect/link/route');

const validOrg = '660e8400-e29b-41d4-a716-446655440000';

function makeReq(body: Record<string, unknown>) {
  return new NextRequest(new URL('/api/connect/link', 'http://localhost'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

function chainFrom(impls: Array<Record<string, unknown>>) {
  let i = 0;
  mockSupabase.from.mockImplementation(() => impls[Math.min(i++, impls.length - 1)]);
}

const roleChain = (role: string) => ({
  select: vi.fn().mockReturnThis(),
  eq: vi.fn().mockReturnThis(),
  single: vi.fn().mockResolvedValue({ data: { role } }),
});

describe('POST /api/connect/link', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockSupabase.auth.getUser.mockResolvedValue({ data: { user: { id: 'u1' } } });
  });

  it('returns 401 for unauthenticated requests', async () => {
    mockSupabase.auth.getUser.mockResolvedValue({ data: { user: null } });
    expect((await POST(makeReq({ org_id: validOrg, slug: 'x' }))).status).toBe(401);
  });

  it('returns 400 for missing org_id', async () => {
    expect((await POST(makeReq({ slug: 'x' }))).status).toBe(400);
  });

  it('returns 400 for missing slug', async () => {
    expect((await POST(makeReq({ org_id: validOrg }))).status).toBe(400);
  });

  it('returns 403 for non-admins', async () => {
    chainFrom([roleChain('org_manager')]);
    expect((await POST(makeReq({ org_id: validOrg, slug: 'x' }))).status).toBe(403);
  });

  it('returns 400 for a malformed slug', async () => {
    chainFrom([roleChain('org_admin')]);
    expect((await POST(makeReq({ org_id: validOrg, slug: 'Bad Slug!' }))).status).toBe(400);
  });

  it('returns 404 when the contributor slug does not resolve', async () => {
    chainFrom([roleChain('org_admin')]);
    getContributor.mockRejectedValue(new ConnectApiError('nope', 404));
    expect((await POST(makeReq({ org_id: validOrg, slug: 'ghost' }))).status).toBe(404);
  });

  it('returns 403 when linking a contributor the admin does not own', async () => {
    chainFrom([roleChain('org_admin')]);
    rpc.mockResolvedValue({ data: false, error: null });
    getContributor.mockResolvedValue({
      data: { profile: { id: 'someone-else', full_name: 'X' } },
    });
    expect((await POST(makeReq({ org_id: validOrg, slug: 'not-mine' }))).status).toBe(403);
    expect(mockSupabase.schema).toHaveBeenCalledWith('public');
    expect(rpc).toHaveBeenCalledWith('owns_contributor', { p_contributor_id: 'someone-else' });
  });

  it("returns 403 when ownership cannot be checked, even for an id equal to the caller's", async () => {
    chainFrom([roleChain('org_admin')]);
    rpc.mockResolvedValue({ data: null, error: { message: 'boom' } });
    getContributor.mockResolvedValue({ data: { profile: { id: 'u1', full_name: 'X' } } });
    expect((await POST(makeReq({ org_id: validOrg, slug: 'mine' }))).status).toBe(403);
  });

  it("links the org to the admin's own resolved contributor", async () => {
    chainFrom([
      roleChain('org_admin'),
      { update: vi.fn().mockReturnThis(), eq: vi.fn().mockResolvedValue({ error: null }) },
    ]);
    rpc.mockResolvedValue({ data: true, error: null });
    getContributor.mockResolvedValue({
      data: { profile: { id: 'org-1', full_name: 'Rooted PTA' } },
    });
    const res = await POST(makeReq({ org_id: validOrg, slug: 'rooted-pta' }));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.connect_contributor_id).toBe('org-1');
    expect(body.contributor.name).toBe('Rooted PTA');
  });
});
