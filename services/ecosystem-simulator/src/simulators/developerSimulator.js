'use strict';

const config = require('../config/env');
const { ensureUserAuthenticated } = require('./authHelper');

function matchCategoryId(categories, hints = []) {
  if (!Array.isArray(categories) || categories.length === 0) return undefined;
  for (const hint of hints) {
    const found = categories.find(
      (c) =>
        c.slug?.toLowerCase().includes(hint.toLowerCase()) ||
        c.name?.toLowerCase().includes(hint.toLowerCase())
    );
    if (found) return found.id;
  }
  return categories[0].id;
}

async function simulateDevelopers(client, blueprint) {
  const catRes = await client.request('/api/v1/marketplace/categories?flat=true');
  const categories = Array.isArray(catRes.data?.items) ? catRes.data.items : [];

  const publishedApis = [];
  const developers = [];

  for (const devSpec of blueprint.developers) {
    const auth = await ensureUserAuthenticated(client, {
      email: devSpec.email,
      role: 'provider',
    });

    // Create organization idempotently (ignore 409 if slug already exists)
    if (devSpec.organization) {
      await client.request('/api/v1/organizations', {
        method: 'POST',
        token: auth.accessToken,
        body: {
          name: devSpec.organization.name,
          slug: devSpec.organization.slug,
        },
      });
    }

    const devRecord = {
      key: devSpec.key,
      userId: auth.user.id,
      email: auth.user.email,
      accessToken: auth.accessToken,
      apiSlugs: [],
    };

    for (const apiSpec of devSpec.apis) {
      // Check if API already exists (idempotent re-seed)
      const existingRes = await client.request(`/api/v1/apis/${apiSpec.slug}`, {
        token: auth.accessToken,
      });

      let api = existingRes.ok ? existingRes.data : null;

      if (!api) {
        const categoryId = matchCategoryId(categories, apiSpec.categorySlugHints);
        const createRes = await client.request('/api/v1/apis', {
          method: 'POST',
          token: auth.accessToken,
          body: {
            name: apiSpec.name,
            slug: apiSpec.slug,
            short_description: apiSpec.shortDescription,
            description: apiSpec.description,
            category_id: categoryId,
            visibility: 'public',
            status: 'published',
            tags: apiSpec.tags,
          },
        });

        if (!createRes.ok) {
          throw new Error(
            `Failed to create API '${apiSpec.slug}': ${createRes.status} ${JSON.stringify(createRes.data)}`
          );
        }
        api = createRes.data;
      }

      // Ensure version pointing to mock-provider-service
      const versRes = await client.request(`/api/v1/apis/${api.id}/versions`, {
        token: auth.accessToken,
      });
      const existingVersions = Array.isArray(versRes.data?.items) ? versRes.data.items : [];
      let versionObj = existingVersions.find((v) => v.version === apiSpec.version);

      if (!versionObj) {
        const baseUrl = `${blueprint.mockProviderBase}${apiSpec.upstreamPath}`;
        const createVerRes = await client.request(`/api/v1/apis/${api.id}/versions`, {
          method: 'POST',
          token: auth.accessToken,
          body: {
            version: apiSpec.version,
            base_url: baseUrl,
            is_default: true,
            status: 'active',
          },
        });
        if (!createVerRes.ok) {
          throw new Error(
            `Failed to create version for '${apiSpec.slug}': ${createVerRes.status} ${JSON.stringify(createVerRes.data)}`
          );
        }
        versionObj = createVerRes.data;
      }

      // Ensure endpoints
      const epRes = await client.request(`/api/v1/apis/${api.id}/endpoints`, {
        token: auth.accessToken,
      });
      const existingEndpoints = Array.isArray(epRes.data?.items) ? epRes.data.items : [];

      for (const epSpec of apiSpec.endpoints) {
        const existingEp = existingEndpoints.find(
          (e) => e.method === epSpec.method && e.path === epSpec.path
        );
        const epPayload = {
          api_version_id: versionObj.id,
          method: epSpec.method,
          path: epSpec.path,
          summary: epSpec.summary,
          description: epSpec.description,
          request_body_schema: epSpec.requestBodySchema || undefined,
          query_parameters: epSpec.queryParameters || undefined,
          response_schema: epSpec.responseSchema || undefined,
        };

        if (!existingEp) {
          await client.request(`/api/v1/apis/${api.id}/endpoints`, {
            method: 'POST',
            token: auth.accessToken,
            body: epPayload,
          });
        } else {
          await client.request(`/api/v1/apis/${api.id}/endpoints/${existingEp.id}`, {
            method: 'PUT',
            token: auth.accessToken,
            body: epPayload,
          });
        }
      }

      // Ensure documentation
      const docsRes = await client.request(`/api/v1/apis/${api.id}/documentation`, {
        token: auth.accessToken,
      });
      const existingDocs = Array.isArray(docsRes.data?.items) ? docsRes.data.items : [];
      if (existingDocs.length === 0 && apiSpec.docs) {
        await client.request(`/api/v1/apis/${api.id}/documentation`, {
          method: 'POST',
          token: auth.accessToken,
          body: {
            type: 'markdown',
            title: `${apiSpec.name} Reference`,
            content: apiSpec.docs,
            format: 'markdown',
          },
        });
      }

      // Upsert encrypted provider config (AES-256-GCM in api-catalog-service)
      await client.request(`/api/v1/apis/${api.id}/provider-config`, {
        method: 'PUT',
        token: auth.accessToken,
        body: {
          auth_type: 'bearer',
          auth_config: { token: config.mockProviderSecret },
          timeout_ms: 8000,
          retry_count: 1,
        },
      });

      // Ensure subscription plans
      const plansRes = await client.request(`/api/v1/apis/${api.id}/plans`);
      const existingPlans = Array.isArray(plansRes.data?.plans) ? plansRes.data.plans : [];
      const createdPlans = [...existingPlans];

      for (const planSpec of apiSpec.plans) {
        if (!createdPlans.some((p) => p.slug === planSpec.slug)) {
          const pRes = await client.request(`/api/v1/apis/${api.id}/plans`, {
            method: 'POST',
            token: auth.accessToken,
            body: planSpec,
          });
          if (pRes.ok && pRes.data?.plan) {
            createdPlans.push(pRes.data.plan);
          }
        }
      }

      devRecord.apiSlugs.push(apiSpec.slug);
      publishedApis.push({
        id: api.id,
        slug: apiSpec.slug,
        name: apiSpec.name,
        version: apiSpec.version,
        providerId: auth.user.id,
        plans: createdPlans,
        sampleCalls: apiSpec.sampleCalls,
      });
    }

    developers.push(devRecord);
  }

  return { developers, publishedApis };
}

module.exports = { simulateDevelopers };
