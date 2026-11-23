# Unit 05: Applications/Sites And Projects

## Goal

Add applications/sites and projects as separate domain objects under client relationships.

## Design

Applications/sites are ongoing assets. Projects are scoped work efforts. This separation matters because a project may create a new app/site or modify an existing one.

## Implementation

### Applications/Sites

- Admin can create, edit, list, and archive applications/sites under a client relationship.
- Include type: website, web application, internal tool, other.
- Use status: active or archived. Archiving preserves the record and its project history.
- Include operational fields: production URL, staging URL, repository URL, notes.
- Clients cannot create applications/sites in v1.

### Projects

- Admin can create, edit, list, and archive projects under a client relationship.
- Project can optionally attach to an existing application/site.
- Project can indicate whether it creates a new asset.
- Use status: planned, in progress, paused, completed, or archived.
  - `ProjectStatus` holds exactly these five: `PLANNED`, `IN_PROGRESS`, `PAUSED`, `COMPLETED`, `ARCHIVED` (Unit 17 retired the synonyms `ACTIVE`, `ON_HOLD` and `COMPLETE`). The UI labels `PAUSED` "On hold" and `COMPLETED` "Complete", as the Unit 17 boards word them.
  - `IN_PROGRESS` is the only status that means work has started.
- Include internal summary, start/target dates, and a separate client-facing description.
  - Columns: `summary`, `startDate`, `targetDate`, `clientFacingDescription`. One column per fact: Unit 17 merged the older duplicates `startsAt` and `clientDescription` into `startDate` and `clientFacingDescription`.
- A project cannot both attach to an existing application/site and indicate that it creates a new asset at creation time. The resulting application/site can be attached later.

## Dependencies

- Client relationship core.

## Verify When Done

- [ ] Admin can create app/site records under a client.
- [ ] Admin can create projects under a client.
- [ ] Project can attach to an existing app/site.
- [ ] Client can view relevant apps/sites and projects read-only if exposed.
- [ ] Client cannot create apps/sites or projects.
