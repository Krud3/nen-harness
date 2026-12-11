---
paths:
# nen:paths
---

# Architecture: hexagonal (ports and adapters)

The backend follows hexagonal architecture as Alistair Cockburn defined it (https://alistair.cockburn.us/hexagonal-architecture/): the application works without its UI or its database, so users, programs or automated tests can drive it, and it is tested in isolation from its run-time devices and databases.

## Parts

| Part | Folder | Holds | May depend on |
|---|---|---|---|
| Application | `application/` | The use cases, written at the application's boundary, and its ports: one API per purposeful conversation with the outside | Only itself, and the modules the test allows, which leave out anything that reaches the file system, the network, a database or the shell |
| Driving adapters | `adapters/driving/` | What drives the application through a port, such as HTTP handlers, CLI commands and queue consumers | The application, and other driving adapters |
| Driven adapters | `adapters/driven/` | What the application drives through a port, such as the database, external APIs and email | The application, and other driven adapters, such as a shared database client |
| Startup | <the entry point, such as `src/main.ts`> | Creates the adapters and passes them into the application | Everything |

<The layout: "Each module under `src/modules/<name>/` has these folders." or "These folders sit at the backend's root, `src/`.">

`<the test's command>` checks these dependencies, and that every backend file belongs to a part. The table it checks is in `<the test's file>`.

## Rules

- Decide a new file's part before writing it. If it fits none, ask; in an orchestrated task, say so in your report instead.
- The application knows nothing of the technology behind a port. Framework, ORM, HTTP and SDK code lives only in adapters and at startup.
- Only the application's own types cross a port: never an ORM model, an HTTP request or an SDK response.
- Driving ports are the application's API, the use cases callers invoke. Driven ports are interfaces the application declares and driven adapters implement, so dependencies point inward.
- Name a port by its purpose, such as `Orders.save(order)`, not by the technology behind it. Moving from one database to another must not change the port.
- An adapter converts between its port's API and its device, and makes no business decisions. That includes errors: a driven adapter turns a database or API error into one of the application's errors, and a driving adapter turns the application's errors into its protocol's, such as an HTTP status, without exposing internal details.
- The application never creates an adapter: startup passes adapters in, through constructors or a factory.

## Tests

- Test the application through its ports: drive it from the tests, and replace each driven adapter with an in-memory one. Never replace the project's own modules.

## This project's conventions (not from the source)

- A driving adapter checks that input is well formed; the application checks the business rules.
- The clock, randomness and new IDs come through driven ports, so tests control them.
- When a use case must change several things at once, the transaction is a driven port too, so no database transaction leaks into the application.
- Each driven adapter has an integration test against what it wraps, such as the test database.
