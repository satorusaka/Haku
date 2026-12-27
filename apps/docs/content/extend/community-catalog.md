---
title: List it in the community catalog
description: How to submit an extension, what is checked, and how updates reach people.
---

The [community catalog](https://github.com/satorusaka/haku-community-catalog) shows your extension under **Discover** to everyone who turned community extensions on. Without it, people can still add your repository themselves under **Extensions › Sources**.

## Submit it

1. [Publish a release](releases.md) from a public repository, and run `npx haku verify`. It must pass.
2. [Fill in the form](https://github.com/satorusaka/haku-community-catalog/issues/new?template=submit.yml) with your repository's address.

The checks answer on your issue in a few minutes. If something is wrong, fix it, then edit the issue to check again. After that a person looks at it once, and it's listed.

## What is checked

Automatically:

- The repository is public, has Issues turned on, and has an open source license GitHub recognizes, such as MIT.
- It has a published release that isn't a pre-release, with the files `haku build` writes.
- `package-lock.json` is committed, and `haku verify` passes.
- `haku.config.ts` has a `description` of up to 160 characters, and an `icon` or `iconFile`.
- No other extension has its `id` or name, here or in the official catalog.

By a person:

- It does what it says.
- Each host, device and permission has a `purpose` that someone who doesn't write code understands.
- It doesn't pretend to be someone else's. When you don't work for the service it connects to, say so in your README.

The catalog has the [full rules](https://github.com/satorusaka/haku-community-catalog#rules-for-authors).

## New releases

Publish a release as usual. The catalog looks for new ones every night and checks them the same way, so you don't submit again.

- A release that asks for more access, such as a new host, or has a new name, waits until a person has looked at it.
- If a check fails, the catalog opens an issue that mentions you, and keeps offering the release before it.

People are told about an update and install it themselves, unless they turned automatic updates on for your extension.

## Withdraw it

[Open an issue](https://github.com/satorusaka/haku-community-catalog/issues/new?template=report.yml). Your extension is no longer offered, and people who have it keep it.

A harmful release is blocked instead: Haku stops its code for everyone, and shows them the reason. Settings and widgets stay, and a fixed release starts it again.
