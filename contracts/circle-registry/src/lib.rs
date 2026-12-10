#![no_std]

use soroban_sdk::{
    contract, contracterror, contractevent, contractimpl, contracttype, Address, BytesN, Env,
    IntoVal, Val, Vec,
};

#[contracttype]
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Circle {
    pub organizer: Address,
    pub members: Vec<Address>,
    pub threshold: u32,
}

#[contracttype]
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum RoundStatus {
    Open,
    Approved,
    Declined,
}

#[contracttype]
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Round {
    pub terms_hash: BytesN<32>,
    pub approvals: u32,
    pub rejections: u32,
    pub status: RoundStatus,
}

#[contracttype]
#[derive(Clone)]
enum Key {
    Circle(BytesN<32>),
    Round(BytesN<32>, u32),
    Vote(BytesN<32>, u32, Address),
}

#[contracterror]
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
#[repr(u32)]
pub enum RegistryError {
    DuplicateCircle = 1,
    InvalidMembers = 2,
    InvalidThreshold = 3,
    MissingCircle = 4,
    InvalidRound = 5,
    DuplicateProposal = 6,
    MissingProposal = 7,
    NotMember = 8,
    WrongTerms = 9,
    DuplicateVote = 10,
    VotingClosed = 11,
}

#[contractevent]
pub struct QuorumReached {
    #[topic]
    pub circle_id: BytesN<32>,
    #[topic]
    pub round: u32,
    pub terms_hash: BytesN<32>,
    pub approvals: u32,
}

fn keep_alive(env: &Env, key: &Key) {
    let extend_to = env.storage().max_ttl().min(518_400);
    let threshold = extend_to / 2;
    env.storage()
        .persistent()
        .extend_ttl(key, threshold, extend_to);
    env.storage().instance().extend_ttl(threshold, extend_to);
}

fn store<T: IntoVal<Env, Val>>(env: &Env, key: &Key, value: &T) {
    env.storage().persistent().set(key, value);
    keep_alive(env, key);
}

#[contract]
pub struct CircleRegistry;

#[contractimpl]
impl CircleRegistry {
    pub fn register_circle(
        env: Env,
        circle_id: BytesN<32>,
        organizer: Address,
        members: Vec<Address>,
        threshold: u32,
    ) -> Result<(), RegistryError> {
        organizer.require_auth();
        let key = Key::Circle(circle_id);
        if env.storage().persistent().has(&key) {
            return Err(RegistryError::DuplicateCircle);
        }
        let count = members.len();
        if !(2..=12).contains(&count) || !members.contains(&organizer) {
            return Err(RegistryError::InvalidMembers);
        }
        let mut seen = Vec::new(&env);
        for member in members.iter() {
            if seen.contains(&member) {
                return Err(RegistryError::InvalidMembers);
            }
            seen.push_back(member);
        }
        if threshold < 2 || threshold <= count / 2 || threshold > count {
            return Err(RegistryError::InvalidThreshold);
        }
        store(
            &env,
            &key,
            &Circle {
                organizer,
                members,
                threshold,
            },
        );
        Ok(())
    }

    pub fn propose(
        env: Env,
        circle_id: BytesN<32>,
        round: u32,
        terms_hash: BytesN<32>,
    ) -> Result<(), RegistryError> {
        let circle =
            Self::get_circle(env.clone(), circle_id.clone()).ok_or(RegistryError::MissingCircle)?;
        circle.organizer.require_auth();
        if round == 0 || terms_hash == BytesN::from_array(&env, &[0; 32]) {
            return Err(RegistryError::InvalidRound);
        }
        let key = Key::Round(circle_id.clone(), round);
        if env.storage().persistent().has(&key) {
            return Err(RegistryError::DuplicateProposal);
        }
        store(
            &env,
            &key,
            &Round {
                terms_hash,
                approvals: 0,
                rejections: 0,
                status: RoundStatus::Open,
            },
        );
        keep_alive(&env, &Key::Circle(circle_id));
        Ok(())
    }

    pub fn vote(
        env: Env,
        circle_id: BytesN<32>,
        round: u32,
        terms_hash: BytesN<32>,
        voter: Address,
        approve: bool,
    ) -> Result<Round, RegistryError> {
        voter.require_auth();
        let circle =
            Self::get_circle(env.clone(), circle_id.clone()).ok_or(RegistryError::MissingCircle)?;
        if !circle.members.contains(&voter) {
            return Err(RegistryError::NotMember);
        }
        let round_key = Key::Round(circle_id.clone(), round);
        let mut proposal: Round = env
            .storage()
            .persistent()
            .get(&round_key)
            .ok_or(RegistryError::MissingProposal)?;
        if proposal.terms_hash != terms_hash {
            return Err(RegistryError::WrongTerms);
        }
        let vote_key = Key::Vote(circle_id.clone(), round, voter);
        if env.storage().persistent().has(&vote_key) {
            return Err(RegistryError::DuplicateVote);
        }
        if proposal.status != RoundStatus::Open {
            return Err(RegistryError::VotingClosed);
        }
        if approve {
            proposal.approvals += 1;
        } else {
            proposal.rejections += 1;
        }
        if proposal.approvals >= circle.threshold {
            proposal.status = RoundStatus::Approved;
            QuorumReached {
                circle_id: circle_id.clone(),
                round,
                terms_hash,
                approvals: proposal.approvals,
            }
            .publish(&env);
        } else if circle.members.len() - proposal.rejections < circle.threshold {
            proposal.status = RoundStatus::Declined;
        }
        store(&env, &vote_key, &approve);
        store(&env, &round_key, &proposal);
        keep_alive(&env, &Key::Circle(circle_id));
        Ok(proposal)
    }

    pub fn get_circle(env: Env, circle_id: BytesN<32>) -> Option<Circle> {
        env.storage().persistent().get(&Key::Circle(circle_id))
    }

    pub fn get_round(env: Env, circle_id: BytesN<32>, round: u32) -> Option<Round> {
        env.storage()
            .persistent()
            .get(&Key::Round(circle_id, round))
    }

    pub fn get_vote(env: Env, circle_id: BytesN<32>, round: u32, voter: Address) -> Option<bool> {
        env.storage()
            .persistent()
            .get(&Key::Vote(circle_id, round, voter))
    }
}

#[cfg(test)]
mod tests;
