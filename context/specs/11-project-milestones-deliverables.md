# Unit 11: Project Milestones And Deliverables

## Goal

Add client-facing operational milestones, approval actions, payment dependencies, and link deliverables.

## Design

Milestones give clients enough visibility without exposing internal task noise. Deliverables are links only in v1 to avoid storage/security cost.

## Implementation

### Milestones

- Create milestones under projects.
- Fields: title, status, target date, client-facing update, payment dependency, approval required.
- Status options should be concise: planned, active, blocked, ready for review, approved, complete.
- Each milestone has a stored `number`, unique within its project, shown wherever the boards number milestones ("Milestone 3 of 4", "Approve milestone 3"). A new milestone takes the project's highest number plus one. Numbers are never reassigned, so a deleted milestone leaves a gap; the "of 4" count is shown only while the numbers run unbroken.
- Admin can delete a milestone from its edit form (board A12) after a confirm. Its deliverables go with it. A milestone with any approval or change-request record cannot be deleted, because that history is the client's audit trail.

### Approvals

- Any client user in the relationship can approve or request changes in v1.
- Record actor and timestamp.
- Require a note for request changes.
- Store approval/request-change history.

### Deliverables

- Add link deliverables under milestones or projects.
- Fields: label, URL, type, notes, visibility.
- No file uploads in v1.
- The add form (board A14) sets label, type (link, document, video, other), who it is visible to (client, or only you) and an optional http or https URL. The board's upload field is not built. A deliverable filed under a milestone must be in that milestone's project.

## Dependencies

- Projects.
- Payment gates.
- Client users.

## Verify When Done

- [ ] Admin can create and update milestones.
- [ ] Milestones can reference payment dependency.
- [ ] Client can approve a milestone.
- [ ] Client can request changes with a note.
- [ ] Approval action records actor and timestamp.
- [ ] Admin can add link deliverables.
